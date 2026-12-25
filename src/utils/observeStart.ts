/**
 * 오류 · 비정상 종료 기록(expo-observe)을 언제 켜고 무엇을 보내는가(12/25). React Native 를 부르지 않는 순수 규칙 — 시험: __tests__/observe1225.test.ts.
 *
 * 네 겹으로 막는다. 하나라도 안 맞으면 아무 일도 하지 않는다.
 *  ① 모으기 시작하는 날(OBSERVE_FROM) 전에는 부품을 부르지도 않는다.
 *  ② 이 빌드에 부품이 있을 때만 — 1.1.3 까지의 앱도 같은 코드를 업데이트로 받는데, 부품이 없는 앱에서 부르면 앱이 죽는다.
 *  ③ app.json 의 consent "not-granted" — 여기서 'granted' 를 부르기 전에는 폰에 적지도 보내지도 않는다.
 *  ④ 앱이 죽는 오류의 글을 지우는 문(scrubError)을 못 끼우면 켜지 않는다.
 */
import { cleanError, scrubError } from './errorScrub';

/** 끄는 스위치 — false 로 바꿔 업데이트하면 그만 모으고 폰에 남은 기록도 지운다 */
export const OBSERVE_ON = true;

/**
 * 이 날부터 모은다 — 방침(public/privacy.html)과 삭제 안내(public/delete-account.html)에 적은 날과 같아야 한다.
 * 방침 9항 "이용자에게 불리한 변경은 30일 전에 공지"에 맞춰 공고일(2026-12-25) + 30일로 잡았다(12/25 대표 결정).
 * 방침 1.6 의 다른 내용(1/1 시행)보다 늦다. 방침을 12/25 뒤에 걸면 이 날도 '건 날 + 30일' 뒤로 늦춘다.
 */
export const OBSERVE_FROM = Date.parse('2027-01-24T00:00:00+09:00');

export const observeOpen = (now: number, from: number = OBSERVE_FROM): boolean => Number.isFinite(now) && now >= from;

/** 오류와 비정상 종료만 — 나머지는 켜지 않는다. 바꾸면 방침 3항과 두 스토어의 개인정보 칸도 같이 고친다 */
export const OBSERVE_CONFIG = {
  /** 켜지는 시간 같은 성능 값은 한 건도 보내지 않는다 */
  sampleRate: 0,
  /** 오류 · 비정상 종료는 모두 보낸다(sampleRate 와 따로 센다) */
  errorSampleRate: 1,
  /** 어느 서버와 주고받았는지 남기지 않는다 */
  networkTraces: false,
} as const;

/** 우리가 직접 알리는 자리 — 정해진 낱말만. 화면 주소나 회원 내용은 넣지 않는다 */
export type ProblemPlace = 'screen' | 'avatar3d';
export type ReportProblem = (e: unknown, where: ProblemPlace) => void;

type Handler = (e: unknown, isFatal?: boolean) => void;
export interface ObserveTool {
  configure(config: typeof OBSERVE_CONFIG): void;
  setConsent(consent: 'granted' | 'not-granted'): Promise<void>;
  reportError(e: unknown, options?: { attributes?: Record<string, string> }): void;
}
export interface ObserveDeps {
  now: number;
  /** 개발 중인 앱 — 켜지 않는다 */
  dev: boolean;
  /** 이 빌드에 부품이 있는가 */
  has: () => boolean;
  /** 부품 부르기 — 위가 모두 맞을 때만 부른다 */
  load: () => ObserveTool;
  /** React Native 의 ErrorUtils */
  errors: { getGlobalHandler: () => Handler | null | undefined; setGlobalHandler: (h: Handler) => void } | null | undefined;
  on?: boolean;
}

const nothing: ReportProblem = () => {};

export function startObserve(d: ObserveDeps): ReportProblem {
  try {
    if (d.dev || !observeOpen(d.now) || !d.has()) return nothing;
    const tool = d.load();
    if (!(d.on ?? OBSERVE_ON)) {
      void tool.setConsent('not-granted').catch(() => {});
      return nothing;
    }
    // 도구가 끼운 처리기보다 바깥에 선다 — 오류 글이 도구와 폰의 기록에 남기 전에 지운다
    const next = d.errors?.getGlobalHandler();
    if (!d.errors || !next) return nothing;
    d.errors.setGlobalHandler((e, isFatal) => next(scrubError(e), isFatal));
    // 설정이 먼저다 — 허락부터 하면 그 사이에 기본값(성능 값까지 전부 보냄)이 된다
    tool.configure(OBSERVE_CONFIG);
    void tool.setConsent('granted').catch(() => {});
    return (e, where) => {
      try { tool.reportError(cleanError(e), { attributes: { where } }); } catch { /* 기록하지 못해도 앱은 그대로 간다 */ }
    };
  } catch {
    return nothing;
  }
}
