/**
 * 구글 · 애플 로그인의 판단만 모은 곳(12/28) — React Native · Firebase 를 쓰지 않아 시험할 수 있다(__tests__/socialFinish1228.test.ts).
 * 실제 로그인은 src/services/socialAuth.ts, 버튼은 src/components/auth/SocialButtons.tsx.
 */
import { krOfUid } from './socialKrUrl';

/** 이 계정에 이어진 회사 — 'Google' · 'Apple' · 'Google · Apple', 없으면 '' (Firebase providerData 의 id 로) */
export function companiesOf(providerIds: readonly string[]): string {
  return [providerIds.includes('google.com') && 'Google', providerIds.includes('apple.com') && 'Apple'].filter(Boolean).join(' · ');
}

/** 화면에 보이는 버튼의 회사 이름 — 안내 글이 없는 버튼을 말하지 않게 */
export function companiesShown(s: { google: boolean; apple: boolean }): string {
  return companiesOf([s.google ? 'google.com' : '', s.apple ? 'apple.com' : '']);
}

/** 애플로만 들어오는 계정인가 — 안드로이드에는 애플 버튼이 없어 비밀번호를 만들어야 거기서도 들어온다(구글 버튼은 두 폰에 다 있다) */
export const appleOnly = (providerIds: readonly string[]): boolean =>
  providerIds.includes('apple.com') && !providerIds.includes('google.com') && !providerIds.includes('password');

/**
 * 비밀번호로 가입했는데 비밀번호가 없어진 계정인가.
 * 이메일 인증을 안 한 비밀번호 계정에 같은 이메일의 구글(지메일) · 애플로 들어오면, Firebase 는 그 계정을 이어 주면서 비밀번호를 지운다
 * (firebase.google.com/docs/auth/users 'Verified email addresses', 12/28 로컬 에뮬레이터로도 확인). 계정 id 와 기록은 그대로다.
 * signedUpBy = 사용자 문서의 authProvider(가입할 때 적힌 값이라 나중에 구글이 이어져도 'email' 그대로다).
 */
export function passwordGone(signedUpBy: string, providerIds: readonly string[]): boolean {
  return signedUpBy === 'email' && !providerIds.includes('password') && companiesOf(providerIds) !== '';
}

/** 애플의 '나의 이메일 가리기' 주소인가 — 대기자 명단의 이메일과 맞을 수 없고, 유저도 외우지 못한다 */
export const hiddenMail = (email: string | null | undefined): boolean => /@privaterelay\.appleid\.com$/i.test((email ?? '').trim());

/** 이 계정으로 들어오는 방법들 — 설정의 '계정'에 한 줄로 보인다 */
export function loginWays(providerIds: readonly string[], uid: string): string[] {
  const kr = krOfUid(uid);
  return [
    companiesOf(providerIds),
    kr === 'kakao' ? '카카오' : kr === 'naver' ? '네이버' : '',
    providerIds.includes('password') ? '이메일' : '',
  ].filter(Boolean);
}

/**
 * 생체 로그인이 안 될 때의 안내 — [비밀번호뿐일 때, 구글 · 애플 버튼도 보일 때].
 * 비밀번호가 없는 사람에게 비밀번호로 하라고 하지 않고, 버튼이 없는 화면에서 '다른 방법'이라고 흐리지도 않는다
 */
const BIO_ELSE = {
  fail: ['로그인에 실패했습니다. 비밀번호로 로그인해 주세요.', '로그인에 실패했습니다. 다른 방법으로 로그인해 주세요.'],
  cancel: ['생체 확인을 마치지 못했어요. 계속 안 되면 비밀번호로 로그인해 주세요.', '생체 확인을 마치지 못했어요. 계속 안 되면 다른 방법으로 로그인해 주세요.'],
  changed: ['기기의 얼굴 · 지문 정보가 바뀌어 생체 로그인이 꺼졌어요. 비밀번호로 로그인한 뒤 내 몸 › 설정에서 다시 켜 주세요.', '기기의 얼굴 · 지문 정보가 바뀌어 생체 로그인이 꺼졌어요. 다른 방법으로 로그인한 뒤 내 몸 › 설정에서 다시 켜 주세요.'],
  removed: ['이 기기의 생체 로그인 등록이 지워졌어요. 비밀번호로 로그인한 뒤 내 몸 › 설정에서 다시 켜 주세요.', '이 기기의 생체 로그인 등록이 지워졌어요. 다른 방법으로 로그인한 뒤 내 몸 › 설정에서 다시 켜 주세요.'],
  server: ['서버 준비가 덜 됐어요. 비밀번호로 로그인해 주세요.', '서버 준비가 덜 됐어요. 다른 방법으로 로그인해 주세요.'],
} as const;
export const bioElse = (why: keyof typeof BIO_ELSE, buttons: boolean): string => BIO_ELSE[why][buttons ? 1 : 0];

/** 오류에 붙은 번호 · 이름 — 없으면 '' */
export function codeOf(e: unknown): string {
  const c = (e as { code?: unknown } | null | undefined)?.code;
  return typeof c === 'string' || typeof c === 'number' ? String(c) : '';
}

/**
 * 로그인이 안 된 까닭
 *  cancel 창을 닫음(조용히) · network 연결 · play 구글 Play 서비스 · appleId 아이폰에 애플 계정이 없음 ·
 *  otherWay 같은 이메일의 계정이 다른 방법으로 있음 · off 콘솔에서 꺼짐 · blocked 막힌 계정 · popup 웹 팝업 막힘 · crowded 같은 인터넷에서 가입이 몰림 · fail 그 밖
 */
export type SocialWhy = 'cancel' | 'network' | 'play' | 'appleId' | 'otherWay' | 'off' | 'blocked' | 'popup' | 'crowded' | 'fail';

const WHY: Record<string, SocialWhy> = {
  // 창을 닫음 — 안드로이드 구글 12501, 아이폰 구글 -5, 애플, 웹 팝업. '이미 열려 있음'(앞선 시도가 새 시도에 밀려남)도 조용히
  '12501': 'cancel', '-5': 'cancel', ERR_REQUEST_CANCELED: 'cancel', 'auth/popup-closed-by-user': 'cancel', 'auth/cancelled-popup-request': 'cancel',
  ASYNC_OP_IN_PROGRESS: 'cancel', '12502': 'cancel',
  // 연결 — 안드로이드 구글 7(연결) · 15(시간 초과), 아이폰은 NSURLError 번호 그대로
  '7': 'network', '15': 'network', '-1001': 'network', '-1003': 'network', '-1004': 'network', '-1005': 'network', '-1009': 'network', '-1020': 'network',
  'auth/network-request-failed': 'network', 'auth/timeout': 'network',
  PLAY_SERVICES_NOT_AVAILABLE: 'play',
  ERR_REQUEST_UNKNOWN: 'appleId',
  'auth/account-exists-with-different-credential': 'otherWay', 'auth/email-already-in-use': 'otherWay',
  'auth/operation-not-allowed': 'off',
  'auth/too-many-requests': 'crowded', 'auth/quota-exceeded': 'crowded',
  'auth/user-disabled': 'blocked',
  'auth/popup-blocked': 'popup',
};

export const socialWhy = (code: string): SocialWhy => (Object.prototype.hasOwnProperty.call(WHY, code) ? WHY[code] : 'fail');

/** 계정이 이미 없다는 답(다른 기기에서 탈퇴 · 로그인 만료 · 막힌 계정). 연결 오류는 여기 없다 */
const GONE: readonly string[] = ['auth/user-token-expired', 'auth/user-not-found', 'auth/user-disabled'];

/**
 * 이 계정이 서버에 아직 있나 — here 있다 · gone 없어졌다 · moved 묻는 사이 다른 계정으로 바뀌었다(새로 들어온 사람을 내보내지 않는다).
 * 물어보지 못했으면(연결 없음) 있는 것으로 본다 — 비행기 모드에서 로그아웃되지 않게.
 */
export async function askAccount(uid: string, reload: () => Promise<unknown>, uidNow: () => string | undefined): Promise<'here' | 'gone' | 'moved'> {
  try {
    await reload();
    return 'here';
  } catch (e) {
    if (!GONE.includes(codeOf(e))) return 'here';
    const now = uidNow();
    return now && now !== uid ? 'moved' : 'gone';
  }
}

/**
 * 애플 연결을 끊는 요청(계정 삭제 때, 애플 심사 5.1.1(v)).
 * Firebase 웹 부품의 revokeAccessToken 은 늘 '접근 토큰'(ACCESS_TOKEN)이라고 적어 보내는데, 앱이 애플에게 받는 것은 '인증 코드'라 끊기지 않는다.
 * 그래서 구글이 만든 아이폰용 Firebase 부품(RevokeTokenRequest)이 보내는 모양 그대로 직접 보낸다 — 종류 CODE, 앱 번들 ID 머리글, redirectUri 없음.
 */
export function appleRevokeRequest(i: { apiKey: string; bundleId: string; code: string; idToken: string }) {
  return {
    url: `https://identitytoolkit.googleapis.com/v2/accounts:revokeToken?key=${encodeURIComponent(i.apiKey)}`,
    init: {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Ios-Bundle-Identifier': i.bundleId },
      body: JSON.stringify({ providerId: 'apple.com', tokenType: 'CODE', token: i.code, idToken: i.idToken }),
    },
  };
}
