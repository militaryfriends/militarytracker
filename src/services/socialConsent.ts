import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * 소셜 로그인 약관 동의(만 14세 · 개인정보 · 건강정보) — 동의 시트를 통과하면 기기에 적어 두고 다음 소셜 로그인은 시트를 건너뛴다.
 * 예전엔 계정과 상관없이 기기에 남아, 같은 폰의 두 번째 계정이 동의 없이 가입됐다(온10). 12/21 7회차 B2부터는
 * 로그아웃 · 탈퇴 · 세션 만료 때 지운다 → 그 기기에서 다음에 소셜로 들어오는 사람(같은 계정 포함)은 시트를 다시 본다.
 * 서버 문서 모양은 바꾸지 않는다(동의 시각을 계정 문서에 남기는 일은 규칙 · 문서 변경이라 따로).
 */
export const SOCIAL_CONSENT_KEY = 'mt-social-consent-v1';

export async function hasSocialConsent(): Promise<boolean> {
  const v = await AsyncStorage.getItem(SOCIAL_CONSENT_KEY).catch(() => null);
  return !!v;
}

export function saveSocialConsent(): void {
  AsyncStorage.setItem(SOCIAL_CONSENT_KEY, new Date().toISOString()).catch(() => {});
}

export async function clearSocialConsent(): Promise<void> {
  await AsyncStorage.removeItem(SOCIAL_CONSENT_KEY).catch(() => {});
}
