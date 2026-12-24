/**
 * 별점 요청 전에 먼저 묻기(12/16, 필라이즈 D277) — "밀터프 어때요?" [좋아요] → 스토어 별점 창(앱 안, expo-store-review)
 * [아쉬워요] → 의견 보내기 화면. 묻는 때: 운동을 3번 이상 끝낸 뒤 · 이 기기에서 처음(나중에 → 30일 뒤 한 번 더, 그 뒤로는 묻지 않는다).
 * 스토어 별점 창은 1.1.3 빌드(nativeRev 5)부터 — 옛 빌드 · 웹은 아예 묻지 않는다(스토어 링크로 내보내지 않는다).
 * 앱 밖 스토어 창은 OS 가 띄울지 말지 정한다(연 3회 제한 · TestFlight 에선 안 뜸).
 */
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { nativeRev, NATIVE_REV_SOCIAL } from '../utils/nativeBuild';
import { mayAskRating, rateLaterCount, type RateSaved } from '../utils/askLater';

const KEY = 'mt-rate-v1';
const MIN_WORKOUTS = 3;

/* eslint-disable @typescript-eslint/no-require-imports */
type SR = typeof import('expo-store-review');
const sr = (): SR => require('expo-store-review');
/* eslint-enable @typescript-eslint/no-require-imports */

async function saved(): Promise<RateSaved | null> {
  const raw = await AsyncStorage.getItem(KEY);
  return raw ? (JSON.parse(raw) as RateSaved) : null;
}

export async function shouldAskRating(workouts: number): Promise<boolean> {
  if (Platform.OS === 'web' || nativeRev() < NATIVE_REV_SOCIAL || workouts < MIN_WORKOUTS) return false;
  try {
    if (!mayAskRating(await saved(), Date.now())) return false;
    return await sr().isAvailableAsync();
  } catch {
    return false;
  }
}

export function answerRating(answer: RateSaved['answer']): void {
  void (async () => {
    const prev = await saved().catch(() => null);
    const next: RateSaved = { at: new Date().toISOString(), answer, ...(answer === 'later' ? { n: rateLaterCount(prev) + 1 } : {}) };
    await AsyncStorage.setItem(KEY, JSON.stringify(next));
  })().catch(() => {});
  if (answer === 'good') sr().requestReview().catch(() => {});
}
