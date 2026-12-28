/**
 * 구글 · 애플 로그인 버튼을 이 폰에서만 보기(12/28) — 진짜 폰에서 먼저 로그인해 본 뒤에 모두에게 연다(src/config/social.ts).
 * 관리자 탭에서 켠다. 이 폰에만 남고 로그아웃해도 그대로다: 버튼이 로그인 화면에 있어서 로그아웃해야 볼 수 있다.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'mt-social-test';

export const socialTestOn = (): Promise<boolean> => AsyncStorage.getItem(KEY).then((v) => v === '1').catch(() => false);
export const setSocialTest = (on: boolean): Promise<void> => (on ? AsyncStorage.setItem(KEY, '1') : AsyncStorage.removeItem(KEY));
