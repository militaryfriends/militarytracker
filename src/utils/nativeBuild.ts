/**
 * 지금 도는 앱 빌드에 묻힌 설정 — 코드 푸시를 받아도 그 빌드의 값 그대로다.
 * app.json `extra.nativeRev`: 네이티브 구성이 바뀔 때마다 올린다.
 *   2 = 안드로이드 R8 끔(3D)   3 = 1.1.1 — 생체 인증 모듈 · 웹뷰(사진으로 내 몸 맞추기)
 *   4 = 1.1.2 — 건강 앱 연동(Apple 건강 · Health Connect, 안드로이드 minSdk 26)
 *   5 = 1.1.3 — 구글 · 애플 로그인, 건강 앱 새 권한(키 · 체지방 · 수면 · 운동 · 안정 심박 · 생일 · 성별), 별점 창, 인트로 소리(expo-audio)
 * 새 네이티브 모듈을 쓰는 화면은 `nativeRev() >= N` 일 때만 연다(옛 빌드가 코드 푸시를 받아도 안 깨지게).
 * 카메라(expo-camera, 12/24 — 바코드 · 영양표시)는 번호를 올리지 않고 `hasNativeCamera()` 로 모듈이 실제로 있는지 본다:
 *   5 는 이미 소셜 로그인 빌드 번호라, 카메라 빌드에 5 를 주면 소셜 버튼이 모듈 없이 켜진다.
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

let camera: boolean | null = null;
/**
 * 이 빌드에 카메라 모듈(expo-camera)이 들어 있는가 — 12/24 뒤에 만든 빌드부터.
 * 같은 1.1.3 이라도 그 전에 만든 테스트 빌드에는 없다. 없는 빌드에서 expo-camera 를 import 하면 앱이 죽으니,
 * 쓰는 쪽은 이 값이 참일 때만 require 한다.
 */
export function hasNativeCamera(): boolean {
  if (camera !== null) return camera;
  camera = false;
  if (Platform.OS === 'web') return camera;
  try {
    camera = !!requireOptionalNativeModule('ExpoCamera');
  } catch {
    camera = false;
  }
  return camera;
}

let observe: boolean | null = null;
/**
 * 이 빌드에 오류 기록 부품(expo-observe)이 들어 있는가 — 12/25 뒤에 만든 빌드부터. 카메라와 같은 방식이다(번호를 올리지 않는다).
 * 부품은 둘이 한 벌이다. 하나라도 없는 빌드에서 부르면 앱이 죽는다.
 */
export function hasNativeObserve(): boolean {
  if (observe !== null) return observe;
  observe = false;
  if (Platform.OS === 'web') return observe;
  try {
    observe = !!requireOptionalNativeModule('ExpoObserve') && !!requireOptionalNativeModule('ExpoAppMetrics');
  } catch {
    observe = false;
  }
  return observe;
}

