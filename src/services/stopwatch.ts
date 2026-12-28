/**
 * 안드로이드 운동 알림 = 큰 숫자 스톱워치(12/28 대표: "휴식중 스탑워치로 바꾸라니깐", "상단바 알림, 잠금화면 상태바 등 전부 그리고 고급스럽게").
 *
 * 알림창 · 잠금 화면에는 큰 숫자, 상태 표시줄에는 작은 아이콘 자리에 같은 숫자. 부품(modules/rest-countdown 의 Stopwatch.java)이
 * 알림을 통째로 맡는다: 띄우기 · 1초마다 숫자 바꾸기 · 휴식이 끝나면 '세트 차례'로 바꾸기 · 버튼. 앱이 얼려져 있어도 버튼이 바로 먹는다.
 * 여기서는 세 상태(쉬는 중 · 세트 차례 · 세트 하는 중)의 글자를 한꺼번에 맡기고, 눌린 버튼을 받는다.
 * 부품은 app.json `extra.nativeParts.stopwatch` 가 적힌 빌드(27)부터. 없는 빌드는 예전 길(services/reminders 의 showWorkoutNotice) 그대로다.
 * 아이폰은 잠금 화면 · 다이내믹 아일랜드가 같은 일을 한다(services/liveActivity).
 *
 * 끄려면 STOPWATCH_ON 을 false 로 바꿔 업데이트한다. 예전 한 줄 알림으로 돌아간다.
 */
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import { hasNativePart } from '../utils/nativeBuild';
import type { StopwatchState, StopwatchTaken } from '../utils/stopwatchState';

export const STOPWATCH_ON = true;

type Tap = { what: string; at: number };
type Mod = {
  show(state: string): Promise<void>;
  clear(): Promise<void>;
  take(): Promise<string>;
  addListener(name: 'onTap', run: (e: Tap) => void): { remove(): void };
};
let mod: Mod | null | undefined;
function native(): Mod | null {
  if (mod !== undefined) return mod;
  mod = null;
  if (!STOPWATCH_ON || Platform.OS !== 'android' || !hasNativePart('stopwatch')) return mod;
  try {
    mod = requireOptionalNativeModule<Mod>('MtRestCountdown');
  } catch {
    mod = null;
  }
  return mod;
}

export function stopwatchOn(): boolean {
  return !!native();
}

/** 띄우거나 고친다 */
export async function stopwatchShow(state: StopwatchState, channel: string): Promise<void> {
  await native()?.show(JSON.stringify({ ...state, channel }));
}

export function stopwatchClear(): void {
  void native()?.clear().catch((e) => {
    if (__DEV__) console.warn('[stopwatch:clear]', e);
  });
}

/** 앱이 꺼져 있는 동안 눌린 버튼들. 한 번 주면 부품이 지운다 */
export async function stopwatchTake(): Promise<StopwatchTaken | null> {
  try {
    const s = await native()?.take();
    return s ? (JSON.parse(s) as StopwatchTaken) : null;
  } catch {
    return null;
  }
}

/** 눌린 버튼(done · more · skip)과 알림을 눌러 연 것(open)을 듣는다. 듣는 동안만 바로 온다 */
export function onStopwatchTap(run: (what: string) => void): () => void {
  const sub = native()?.addListener('onTap', (e) => run(e.what));
  return () => sub?.remove();
}
