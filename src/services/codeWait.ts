/**
 * 링크로 받은 이벤트 코드를 가입할 때까지 들고 있기(2027-01-01, utils/eventBonus.ts).
 * 링크 페이지의 [앱에서 1개월 받기]를 누른 사람이 아직 로그인 전이면 첫 화면으로 보내지면서 코드가 사라진다.
 * 기기에만 적고, 쓰거나 이레가 지나면 지운다.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { linkCode } from '../utils/eventBonus';

const KEY = 'mt-link-code';
const KEEP_MS = 7 * 86_400_000;

export function holdCode(code: string): void {
  AsyncStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() })).catch(() => {});
}
export async function heldCode(): Promise<string | null> {
  try {
    const v = JSON.parse((await AsyncStorage.getItem(KEY)) ?? 'null') as { code?: unknown; at?: number } | null;
    return v && Date.now() - Number(v.at) < KEEP_MS ? linkCode(v.code) : null;
  } catch { return null; }
}
export function dropCode(): void { AsyncStorage.removeItem(KEY).catch(() => {}); }
