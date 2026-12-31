/**
 * 아이폰 잠금 화면 · 다이내믹 아일랜드의 '운동 중' 표시(Live Activity).
 * 12/25 대표: "백그라운드 인터페이스도 함께 넣어줘 … 알림창바든 상단바에 야무지게 이쁘게 들어가게"
 *  · 12/28 큰 숫자 스톱워치: 위젯을 새로 만들었다(modules/workout-live, nativeParts.stopwatchLive 가 적힌 빌드부터). 안드로이드 알림과 같은 짜임이다.
 *    숫자는 iOS 가 세고, 휴식이 끝나는 순간 앱이 멈춰 있어도 '3세트 차례'로 바뀐다. 아래 '옛 위젯' 이야기는 1.1.4 의 빌드 25 것.
 *  · 부품(expo-live-activity)과 위젯이 든 아이폰 빌드에서만 — 없는 빌드 · 안드로이드 · 웹에서는 아무것도 하지 않는다.
 *    그 패키지의 JS 는 import 하지 않는다(부품이 없는 빌드에서는 import 만으로 죽는다). 네이티브 함수를 직접 부른다.
 *  · 쉬는 중 = 남은 시간이 스스로 줄어드는 막대(앱이 멈춰 있어도 iOS 가 센다). 세트 차례 = 오늘 운동이 얼마나 끝났는지 막대.
 *  · 시작은 앱이 앞에 있을 때만 된다(iOS 규칙) → 운동 화면이 뜰 때 시작하고, 바뀔 때마다 고치고, 화면을 떠나면 끝낸다.
 *  · 회원이 표시를 밀어 지웠으면 그 운동에서는 다시 띄우지 않는다.
 *  · 앱이 강제로 꺼져 남은 표시는 다음에 켤 때 지운다(liveSweep).
 * 끄려면 LIVE_ON 을 false 로 바꿔 업데이트한다.
 */
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import AsyncStorage from '@react-native-async-storage/async-storage';
import PALETTE from '../theme/palette.json';
import { hasNativePart } from '../utils/nativeBuild';
import { liveFlipIn, liveState, type LiveInput, type LiveState } from '../utils/liveState';

export const LIVE_ON = true;
const KEY = 'mt-live-activity';

interface Native {
  startActivity(state: LiveState, config?: Record<string, unknown>): string | undefined;
  updateActivity(id: string, state: LiveState): void;
  stopActivity(id: string, state: { title: string }): void;
}

/** 앱 화면과 같은 검정 바탕 · 흰 글자, 남은 시간 막대만 포인트 색 */
const CONFIG = {
  backgroundColor: PALETTE.dark.bg,
  titleColor: PALETTE.dark.ink,
  subtitleColor: PALETTE.dark.mid,
  progressViewTint: PALETTE.dark.red,
  progressViewLabelColor: PALETTE.dark.ink,
  timerType: 'digital',
  imagePosition: 'right',
  imageAlign: 'center',
  imageHeight: 40,
  contentFit: 'contain',
  paddingDetails: { horizontal: 20, top: 16, bottom: 16 },
};

let mod: Native | null | undefined;
function native(): Native | null {
  if (mod !== undefined) return mod;
  mod = null;
  if (!LIVE_ON || Platform.OS !== 'ios' || !hasNativePart('liveActivity')) return mod;
  try {
    mod = (requireOptionalNativeModule('ExpoLiveActivity') as Native | null) ?? null;
  } catch {
    mod = null;
  }
  return mod;
}

/** 새 위젯(modules/workout-live) */
interface Watch { show(json: string): boolean; end(): void }
let watchMod: Watch | null | undefined;
function watchNative(): Watch | null {
  if (watchMod !== undefined) return watchMod;
  watchMod = null;
  if (!LIVE_ON || Platform.OS !== 'ios' || !hasNativePart('stopwatchLive')) return watchMod;
  try {
    watchMod = (requireOptionalNativeModule('MtWorkoutLive') as Watch | null) ?? null;
  } catch {
    watchMod = null;
  }
  return watchMod;
}

/** 잠금 화면에 스톱워치 위젯이 있는 아이폰 빌드인가 — 참이면 알림 목록의 한 줄에는 시각을 적지 않는다(같은 시간을 두 번 말하지 않게) */
export function liveWatchOn(): boolean {
  return !!watchNative();
}

let id: string | null = null;
let last = '';
/** 못 띄웠거나 회원이 지웠다 — 이 운동이 끝날 때까지 다시 시도하지 않는다 */
let dead = false;
let flip: ReturnType<typeof setTimeout> | null = null;

async function remember(now: string): Promise<void> {
  try {
    const old = await AsyncStorage.getItem(KEY);
    if (old && old !== now) { try { native()?.stopActivity(old, { title: ' ' }); } catch { /* 이미 없음 */ } }
    await AsyncStorage.setItem(KEY, now);
  } catch { /* 저장 실패 — 표시는 그대로 */ }
}

/** 지금 상태로 띄우거나 고친다. 같은 내용이면 아무것도 하지 않는다 */
export function liveShow(o: LiveInput): void {
  const w = watchNative();
  if (w) {
    if (!o.watch) return;
    const json = JSON.stringify(o.watch);
    if (json === last) return;
    last = json;
    // 회원이 밀어 지웠으면 부품이 다시 띄우지 않는다. 앱이 뒤에 있어 못 띄운 것은 다음에 바뀔 때 다시 해 본다
    try { w.show(json); } catch { last = ''; }
    return;
  }
  const m = native();
  if (!m || dead) return;
  const now = Date.now();
  const state = liveState(o, now);
  const sig = JSON.stringify(state);
  if (flip) { clearTimeout(flip); flip = null; }
  // 휴식이 끝나는 순간 '세트 차례'로 — 앱이 살아 있는 동안만 돈다(멈춰 있으면 돌아왔을 때 고친다)
  const wait = liveFlipIn(o, now);
  if (wait !== null) flip = setTimeout(() => { flip = null; liveShow({ ...o, restEndsAt: null }); }, wait);
  if (sig === last) return;
  try {
    if (id) m.updateActivity(id, state);
    else {
      id = m.startActivity(state, CONFIG) || null;
      if (id) void remember(id);
      else dead = true;
    }
    last = sig;
  } catch {
    dead = true;
  }
}

/** 운동 화면을 떠났다 — 표시를 바로 지운다 */
export function liveEnd(): void {
  const w = watchNative();
  if (w) { last = ''; try { w.end(); } catch { /* 이미 없음 */ } return; }
  if (flip) { clearTimeout(flip); flip = null; }
  const was = id;
  id = null; last = ''; dead = false;
  const m = native();
  if (!m || !was) return;
  try { m.stopActivity(was, { title: ' ' }); } catch { /* 이미 없음 */ }
  void AsyncStorage.removeItem(KEY).catch(() => {});
}

/** 앱을 켤 때 한 번 — 지난번에 앱이 강제로 꺼져 남은 표시를 지운다 */
export async function liveSweep(): Promise<void> {
  const w = watchNative();
  if (w) { if (!last) try { w.end(); } catch { /* 이미 없음 */ } return; }
  const m = native();
  if (!m) return;
  try {
    const old = await AsyncStorage.getItem(KEY);
    if (!old || old === id) return;
    try { m.stopActivity(old, { title: ' ' }); } catch { /* 이미 없음 */ }
    if (!id) await AsyncStorage.removeItem(KEY);
  } catch { /* 다음에 켤 때 다시 */ }
}
