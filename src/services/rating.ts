/**
 * 별점 요청 — 스토어 별점 창(앱 안, expo-store-review)만 바로 띄운다. 때: 운동을 3번 이상 끝낸 뒤 · 이 기기에서 한 번.
 * 12/25 심사 점검: 먼저 "써 보니 어때요?"를 묻고 '좋아요'만 별점 창으로 보내던 것을 뺐다(필라이즈 D277). 두 스토어 모두 금지한다 —
 * 애플 5.6.1(자체 별점 창 금지) · 구글 인앱 리뷰 지침(별점 창 앞에서 의견을 묻지 말 것). 의견 보내기는 오늘 탭 · 설정에 늘 있다.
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

/** 운동을 끝내고 완료 화면을 닫았을 때 부른다. 스토어 창이 실제로 뜨는지는 OS 가 정한다 */
export async function askRating(workouts: number): Promise<void> {
  if (Platform.OS === 'web' || nativeRev() < NATIVE_REV_SOCIAL || workouts < MIN_WORKOUTS) return;
  try {
    if (!mayAskRating(await saved(), Date.now()) || !(await sr().isAvailableAsync())) return;
    await AsyncStorage.setItem(KEY, JSON.stringify({ at: new Date().toISOString(), answer: 'asked' } satisfies RateSaved));
    await sr().requestReview();
  } catch {
    // 별점은 못 물어도 그만이다
  }
}
