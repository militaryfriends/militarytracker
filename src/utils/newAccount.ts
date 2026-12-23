/**
 * 서버 답 없이 화면을 열 때 온보딩부터 보낼까(12/21 5차 · 통14) — src/services/session.ts 의 openWithoutServer 가 쓴다.
 *
 * 기기에 사용자 문서가 없고(로그아웃하면 지운다) 서버 답도 8초 안에 안 오면, 온보딩을 마쳤는지 알 수 없는 채로 화면을 열어야 한다.
 *  · 보통은 마친 것으로 보고 홈으로 보낸다(문서가 오면 구독이 고친다).
 *  · 서버가 '사용자 문서 없음'을 확인했으면 온보딩부터.
 *  · 가입한 지 10분이 안 된 계정도 온보딩부터(12/21 — 새 소셜 가입자가 빈 홈으로 가던 것).
 *
 * 그런데 가입 10분 안에 온보딩을 마치고 로그아웃 → 다시 로그인한 사람도 '방금 가입한 계정'이라, 서버 답이 늦으면
 * 문서가 올 때까지 온보딩이 다시 열렸다(그 사이 온보딩을 다시 진행할 수도 있었다).
 * 그래서 '이 기기에서 이 계정이 온보딩을 끝낸 것을 본 적이 있다'는 표시를 기기에 따로 남긴다
 * (AsyncStorage, 계정별 열쇠 — 로그아웃해도 남는다. 서버 문서에는 아무것도 쓰지 않는다).
 * 표시가 있으면 방금 가입한 계정이어도 홈으로 보낸다. 서버가 '문서 없음'을 확인한 경우는 표시가 있어도 온보딩부터.
 *
 * 순수 함수만 둔다 — npm test 로 돈다.
 */

/** 가입한 지 이 안이면 '방금 가입한 계정' */
export const NEW_ACCOUNT_MS = 10 * 60_000;

/** 기기에 남기는 표시의 열쇠 — 값은 '1' */
export const onboardedKey = (uid: string): string => `mt-onboarded:${uid}`;

/** 방금 가입한 계정인가 — creationTime 은 Firebase Auth 의 metadata.creationTime(날짜 글자). 읽을 수 없으면 아니다 */
export function isRecentAccount(creationTime: string | null | undefined, now: number): boolean {
  const created = Date.parse(creationTime ?? '');
  return Number.isFinite(created) && Number.isFinite(now) && now - created < NEW_ACCOUNT_MS;
}

export interface OnboardFirstInput {
  /** 서버가 '사용자 문서 없음'을 확인했다 */
  serverMissing: boolean;
  /** Firebase Auth 의 metadata.creationTime */
  creationTime: string | null | undefined;
  /** 이 기기에서 이 계정이 온보딩을 끝낸 것을 본 적이 있다 */
  onboardedHere: boolean;
}

/** 서버 답 없이 열 때 온보딩부터 보낼까 */
export function onboardFirst(i: OnboardFirstInput, now: number): boolean {
  if (i.serverMissing) return true;
  return isRecentAccount(i.creationTime, now) && !i.onboardedHere;
}
