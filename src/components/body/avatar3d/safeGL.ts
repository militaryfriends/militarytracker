/**
 * expo-gl GLView 의 안전판(12/24 실제 유저 점검).
 *
 * 안드로이드는 화면이 가려지면 그리기 판을 바로 치우고, 다시 보이면 새 판을 만들어 다시 알려 준다.
 * 3D 가 준비되는 1초 안에 화면을 넘기면 두 가지가 터졌다(에뮬레이터, 규격 8개를 훑는 동안 빈 화면 3번):
 *  1) '판이 생겼다'는 알림이 판을 치운 뒤에 도착 → expo-gl 이 없는 판에 손을 대다 오류
 *     (Cannot set property '__expoSetLogging' of undefined). 화면 그리기 밖의 오류라 앱 전체가 검은 빈 화면이 됐다.
 *  2) 그리는 도중에 판이 치워짐 → three 오류(precision of undefined)를 '이 폰은 3D 고장'으로 적어,
 *     앱을 다시 켤 때까지 몸이 평면 그림으로만 나왔다.
 * 둘 다 고장이 아니다 — 건너뛰고 기다리면 화면이 다시 보일 때 새 알림이 온다. 그동안은 자리 표시(사진)가 보인다.
 */
type SurfaceEvent = { nativeEvent: { exglCtxId: number } };
type GLInstance = { _onSurfaceCreate: (e: SurfaceEvent) => void };
type PrecisionGL = Pick<WebGLRenderingContext, 'getShaderPrecisionFormat' | 'FRAGMENT_SHADER' | 'MEDIUM_FLOAT'>;

/** 그리기 판이 아직 있나 — expo-gl 이 네이티브에서 넣어 주는 전역 표 */
export function hasContext(id: number): boolean {
  const map = (globalThis as { __EXGLContexts?: Record<string, unknown> }).__EXGLContexts;
  return !!map && map[String(id)] != null;
}

/** 알림을 받는 함수를 감싼다 — 판이 이미 없으면 건너뛴다 */
export function guardSurfaceCreate(view: GLInstance): void {
  const orig = view._onSurfaceCreate;
  if (typeof orig !== 'function') return;
  view._onSurfaceCreate = (e) => {
    if (hasContext(e.nativeEvent.exglCtxId)) orig(e);
  };
}

/** 그리던 판이 치워졌나 — 치워진 판은 무엇을 물어도 undefined 를 준다(살아 있으면 늘 객체) */
export function contextGone(gl: PrecisionGL): boolean {
  try {
    return gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.MEDIUM_FLOAT) == null;
  } catch {
    return true;
  }
}
