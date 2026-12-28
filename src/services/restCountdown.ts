/**
 * 안드로이드 알림 목록의 '휴식 중' 한 줄에 스스로 줄어드는 남은 시간(2026-12-25 대표: "남은 시간 그냥 타이머처럼 띄워주는 게 나을 듯.
 * 아무도 정확한 시간 안 궁금하고, 얼마나 남았는지를 알아야 하니까").
 *
 * 알림 라이브러리(expo-notifications)에는 '스스로 세는 시간' 옵션이 없다. 그래서 작은 부품(modules/rest-countdown)이 떠 있는 그 한 줄을
 * 찾아 카운트다운만 얹는다 — 버튼([+30초] [휴식 끝내기]) · 색 · 아이콘 · 누름 처리는 라이브러리 것 그대로다.
 * 끝나는 순간에는 그 한 줄을 지운다(그대로 두면 0 아래로 계속 내려간다). 그 뒤는 같은 시각에 울리는 '휴식 끝' 알림이 이어받는다.
 * 부품은 app.json `extra.nativeParts.restCountdown` 이 적힌 빌드부터 들어 있다. 없는 빌드(1.1.2 · 1.1.3 · 1.1.4)에서는 아무 일도 하지 않고,
 * 제목은 예전 글('휴식 중 · 오후 9:53에 끝나요') 그대로다(SessionPlayer 의 restTitle).
 * 아이폰은 잠금 화면 · 다이내믹 아일랜드가 같은 일을 한다(services/liveActivity).
 *
 * 끄려면 REST_COUNTDOWN_ON 을 false 로 바꿔 업데이트한다 — 예전 글로 돌아간다.
 */
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import { hasNativePart } from '../utils/nativeBuild';

export const REST_COUNTDOWN_ON = true;

type Mod = {
  start(tag: string, endsAt: number): Promise<void>;
  /** 세트를 하는 중에 올라가는 시간 — nativeParts.setCount 가 적힌 빌드에만 있다 */
  startUp?(tag: string, since: number): Promise<void>;
  stop(): Promise<void>;
};
let mod: Mod | null | undefined;
function native(): Mod | null {
  if (mod !== undefined) return mod;
  mod = null;
  if (!REST_COUNTDOWN_ON || Platform.OS !== 'android' || !hasNativePart('restCountdown')) return mod;
  try {
    mod = requireOptionalNativeModule<Mod>('MtRestCountdown');
  } catch {
    mod = null;
  }
  return mod;
}

/** 이 빌드에서 알림의 남은 시간이 스스로 줄어드는가 — 참이면 제목에 끝나는 시각을 적지 않는다 */
export function restCountdownOn(): boolean {
  return !!native();
}

/** 알림 data 에 넣는 끝나는 시각의 이름 — 부품이 이 값이 같은 알림에만 얹는다(RestCountdown.DATA_ENDS) */
export const REST_ENDS_KEY = 'restEndsAt';

/**
 * tag 알림(방금 띄운 '휴식 중' 한 줄) 가운데 data 의 끝나는 시각이 endsAt(epoch ms)인 것에 카운트다운을 얹는다.
 * 끝나는 순간 부품이 그 한 줄을 지운다. 다시 부르면 앞의 것은 버린다([+30초]).
 */
export function startRestCountdown(tag: string, endsAt: number): void {
  const m = native();
  if (!m) return;
  void m.start(tag, endsAt).catch((e) => {
    if (__DEV__) console.warn('[restCountdown:start]', e);
  });
}

/** 알림 data 에 넣는 세트 시작 시각의 이름(RestCountdown.DATA_SINCE) */
export const SET_SINCE_KEY = 'setSince';

/** 이 빌드에서 '세트 하는 중' 알림에 흐른 시간이 올라가는가(12/28) */
export function setCountOn(): boolean {
  return hasNativePart('setCount') && typeof native()?.startUp === 'function';
}

/** tag 알림 가운데 data 의 시작 시각이 since(epoch ms)인 것에 올라가는 시간을 얹는다 */
export function startSetCount(tag: string, since: number): void {
  if (!setCountOn()) return;
  void native()?.startUp?.(tag, since).catch((e) => {
    if (__DEV__) console.warn('[restCountdown:startUp]', e);
  });
}

/** 카운트다운을 그만둔다 — '다음 세트 차례' 한 줄을 띄우기 전, 알림을 지울 때 */
export function stopRestCountdown(): void {
  const m = native();
  if (!m) return;
  void m.stop().catch((e) => {
    if (__DEV__) console.warn('[restCountdown:stop]', e);
  });
}
