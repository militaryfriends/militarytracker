/**
 * 의견에 저절로 붙는 '방금 보던 화면' 한 장(12/31 대표: "사진 하나는 이전 페이지의 화면이 자동으로 하나 가져와져야지").
 * 의견 버튼을 누르는 순간, 의견 화면으로 넘어가기 전에 찍어 두고(openWithShot) 의견 화면이 한 번 꺼내 쓴다(takeShot).
 * 찍은 것은 기기 안에만 있다. 보내기를 눌러야 다른 사진과 똑같이 올라가고, 보내는 사람이 ×로 뺄 수 있다.
 * 찍는 부품(react-native-view-shot)은 12/31 뒤에 만든 빌드부터 들어 있다. 없는 빌드 · 웹에서는 예전처럼 사진 없이 열린다.
 */
import { captureShot } from './screenShot';

/** 찍는 데 이보다 오래 걸리면 기다리지 않고 연다. 버튼이 안 눌린 것처럼 보이면 안 된다 */
export const SHOT_WAIT_MS = 700;

let shot: string | null = null;
let opening = false;

/** 지금 화면을 찍고 나서 연다. 찍지 못해도 꼭 연다 */
export async function openWithShot(go: () => void, capture: () => Promise<string | null> = captureShot, wait = SHOT_WAIT_MS): Promise<void> {
  if (opening) return;
  opening = true;
  shot = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    shot = await Promise.race([
      capture().catch(() => null),
      new Promise<null>((r) => { timer = setTimeout(() => r(null), wait); }),
    ]);
  } catch {
    shot = null;
  } finally {
    clearTimeout(timer);
    opening = false;
  }
  go();
}

/** 찍어 둔 화면. 비우는 것은 clearShot 이 따로 한다(화면이 그리는 도중에 바깥 값을 바꾸지 않게) */
export const peekShot = (): string | null => shot;
export const clearShot = (): void => { shot = null; };
