/**
 * 지금 도는 앱 빌드에 묻힌 설정 — 코드 푸시를 받아도 그 빌드의 값 그대로다.
 * app.json `extra.nativeRev`: 네이티브 구성이 바뀔 때마다 올린다.
 *   2 = 안드로이드 R8 끔(3D)   3 = 1.1.1 — 생체 인증 모듈 · 웹뷰(사진으로 내 몸 맞추기)
 *   4 = 1.1.2 — 건강 앱 연동(Apple 건강 · Health Connect, 안드로이드 minSdk 26)
 *   5 = 1.1.3 — 구글 · 애플 로그인, 건강 앱 새 권한(키 · 체지방 · 수면 · 운동 · 안정 심박 · 생일 · 성별), 별점 창, 인트로 소리(expo-audio)
 * 새 네이티브 모듈을 쓰는 화면은 `nativeRev() >= N` 일 때만 연다(옛 빌드가 코드 푸시를 받아도 안 깨지게).
 * 카메라(expo-camera, 12/24 — 바코드 · 영양표시)는 번호를 올리지 않고 `hasNativeCamera()` 로 모듈이 실제로 있는지 본다:
 *   5 는 이미 소셜 로그인 빌드 번호라, 카메라 빌드에 5 를 주면 소셜 버튼이 모듈 없이 켜진다.
 * 번호 없이 '이 빌드에 이게 들었나'만 적는 표가 따로 있다 — app.json `extra.nativeParts`(아래 hasNativePart, 12/25).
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


/** app.json `extra.nativeParts` 에 적는 이름 — 그 빌드에 든 파일 · 권한 */
export type NativePart =
  /** 휴식 끝 알림 전용 소리(assets/sounds/rest_end.wav)와 알림 아이콘 — 12/25 뒤에 만든 빌드 */
  | 'restSound'
  /** 아이폰 잠금 화면 · 다이내믹 아일랜드의 '운동 중' 표시(위젯 확장이 든 빌드) */
  | 'liveActivity'
  /** 아이폰 '시간에 민감한 알림' 권한 — 집중 모드 · 알림 요약 중에도 휴식 끝 알림이 바로 뜬다 */
  | 'timeSensitive'
  /** 건강 앱의 운동 · 거리 읽기 권한(워치 운동) — 12/25 뒤에 만든 빌드. 안드로이드는 선언 안 된 권한을 물으면 실패한다 */
  | 'healthWorkouts'
  /** 구글 로그인이 돌아올 주소(아이폰 Info.plist 의 URL 스킴)가 든 빌드 — 12/25 뒤에 만든 빌드. 버튼은 src/config/social.ts 값이 채워져야 보인다 */
  | 'googleSignIn'
  /** 애플 로그인 권한(Sign in with Apple)이 든 빌드 — 애플 계정으로 서명을 새로 만든 빌드에만 */
  | 'appleSignIn'
  /** 안드로이드 알림의 '휴식 중' 한 줄에 스스로 줄어드는 남은 시간(modules/rest-countdown) — 1.1.4 다음 빌드부터. 쓰는 곳: services/restCountdown */
  | 'restCountdown'
  /** '세트 하는 중' 알림에 올라가는 시간(modules/rest-countdown 의 startUp, 12/28) */
  | 'setCount'
  /** 그 시간을 상태 표시줄 · 잠금 화면에도(안드로이드 16 의 '실시간 알림' 권한과 부탁, 12/28) — 1.1.4 의 빌드 26 다음부터. 쓰는 곳: services/restCountdown */
  | 'statusTime'
  /** 휴식 · 세트 시간을 큰 숫자로 보여 주는 안드로이드 알림을 부품이 통째로 맡는다(modules/rest-countdown 의 Stopwatch, 12/28) — 빌드 27부터. 쓰는 곳: services/stopwatch */
  | 'stopwatch'
  /** 같은 스톱워치를 아이폰 잠금 화면 · 다이내믹 아일랜드에(modules/workout-live + plugins/withWorkoutLive, 12/28). 쓰는 곳: services/liveActivity */
  | 'stopwatchLive'
  /** 안드로이드가 서버에서 보낸 알림을 받을 수 있는 빌드(google-services.json 이 든 빌드, 12/31) — 1.1.5 (28) 부터. 아이폰은 이 표 없이도 받는다. 쓰는 곳: services/reminders pushToken */
  | 'androidPush'
  /** 아이폰 웹뷰의 파일 고르기에서 영상을 골라도 되는 빌드(마이크 설명 글이 들어 있다, 2027-01-02) — 1.1.5 다음 빌드부터. 없는 빌드에서 '비디오 찍기'를 누르면 앱이 꺼진다. 쓰는 곳: app/history/import */
  | 'webVideo'
  /** 앱 안 브라우저 창(expo-web-browser) — 카카오 · 네이버 로그인처럼 웹 창으로 다녀오는 일을 나중에 코드 푸시로 붙일 때 쓴다. 지금 쓰는 화면은 없다 */
  | 'webBrowser';
let parts: Record<string, unknown> | null = null;
/**
 * 이 빌드에 그 파일 · 권한이 들었는가. 코드 푸시를 받아도 그 빌드의 값 그대로다(nativeRev 와 같은 자리에서 읽는다).
 * 소리 파일이 없는 빌드에서 그 소리로 알림 채널을 만들면 안드로이드에서 소리 없는 채널이 된다 — 쓰는 쪽은 이 값이 참일 때만.
 */
export function hasNativePart(name: NativePart): boolean {
  if (parts === null) {
    parts = {};
    if (Platform.OS !== 'web') {
      try {
        const raw = (requireOptionalNativeModule('ExponentConstants') as { manifest?: unknown } | null)?.manifest;
        const cfg = (typeof raw === 'string' ? JSON.parse(raw) : raw) as { extra?: { nativeParts?: Record<string, unknown> } } | null;
        parts = cfg?.extra?.nativeParts ?? {};
      } catch {
        parts = {};
      }
    }
  }
  return parts[name] === true;
}
