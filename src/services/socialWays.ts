/**
 * 이 기기에서 쓰던 계정이 어떤 방법으로 로그인하는지('Google' · '이메일' …) 적어 둔다(12/28) — 로그아웃한 뒤 로그인 버튼 위에 한 줄로 알려 준다.
 * 다른 방법을 누르면 빈 새 계정이 만들어져 기록이 사라진 것처럼 보인다. 이메일 · 계정 id 는 적지 않고, 탈퇴하면 지운다.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'mt-login-ways';

export function saveLoginWays(ways: string[]): void {
  AsyncStorage.setItem(KEY, JSON.stringify(ways)).catch(() => {});
}

export async function lastLoginWays(): Promise<string[]> {
  try {
    const v: unknown = JSON.parse((await AsyncStorage.getItem(KEY)) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export async function clearLoginWays(): Promise<void> {
  await AsyncStorage.removeItem(KEY).catch(() => {});
}
