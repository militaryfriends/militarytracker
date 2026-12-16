/**
 * 지금 도는 앱 빌드에 묻힌 설정 — 코드 푸시를 받아도 그 빌드의 값 그대로다.
 * app.json `extra.nativeRev`: 네이티브 구성이 바뀔 때마다 올린다.
 *   2 = 안드로이드 R8 끔(3D)   3 = 1.1.1 — 생체 인증 모듈 · 웹뷰(사진으로 내 몸 맞추기)
 *   4 = 1.1.2 — 건강 앱 연동(Apple 건강 · Health Connect, 안드로이드 minSdk 26)
 *   5 = 1.1.3 — 구글 · 애플 로그인, 건강 앱 새 권한(키 · 체지방 · 수면 · 운동 · 안정 심박 · 생일 · 성별), 별점 창, 인트로 소리(expo-audio)
 * 새 네이티브 모듈을 쓰는 화면은 `nativeRev() >= N` 일 때만 연다(옛 빌드가 코드 푸시를 받아도 안 깨지게).
 * 웹은 0.
 */
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

let cached: number | null = null;
export function nativeRev(): number {
  if (cached !== null) return cached;
  cached = 0;
  if (Platform.OS === 'web') return cached;
  try {
    const raw = (requireOptionalNativeModule('ExponentConstants') as { manifest?: unknown } | null)?.manifest;
    const cfg = (typeof raw === 'string' ? JSON.parse(raw) : raw) as { extra?: { nativeRev?: number } } | null;
    cached = Number(cfg?.extra?.nativeRev) || 0;
  } catch {
    cached = 0;
  }
  return cached;
}
/** 생체 인증 · 웹뷰가 든 빌드(1.1.1)부터 */
export const NATIVE_REV_BIO = 3;
/** 건강 앱 연동(HealthKit · Health Connect)이 든 빌드(1.1.2)부터 */
export const NATIVE_REV_HEALTH = 4;
/** 구글 · 애플 로그인 · 건강 앱 새 권한이 든 빌드(1.1.3)부터 */
export const NATIVE_REV_SOCIAL = 5;
