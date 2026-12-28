/**
 * 안드로이드 알림 목록의 '휴식 중' 한 줄에 스스로 줄어드는 남은 시간(2026-12-25 대표: "남은 시간 그냥 타이머처럼 띄워주는 게 나을 듯.
 * 아무도 정확한 시간 안 궁금하고, 얼마나 남았는지를 알아야 하니까").
 *
 * 알림 라이브러리(expo-notifications)에는 '스스로 세는 시간' 옵션이 없다. 그래서 작은 부품(modules/rest-countdown)이 떠 있는 그 한 줄을
 * 찾아 카운트다운만 얹는다 — 버튼([+30초] [휴식 끝내기]) · 색 · 아이콘 · 누름 처리는 라이브러리 것 그대로다.
 * 끝나는 순간에는 그 한 줄을 '3세트 차례'와 끝난 뒤 흐른 시간으로 바꾼다(12/28, REST_NEXT_KEY). 앱이 얼려져 있어도 부품이 바꾼다.
 * 빌드 26 에 든 옛 부품은 이 값을 모르니 예전처럼 지운다. 소리는 같은 시각에 울리는 '휴식 끝' 알림이 낸다.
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

/** 알림 data 에 넣는, 휴식이 끝난 뒤의 제목(RestCountdown.DATA_NEXT)과 그때 뺄 버튼의 글자(DATA_DROP) */
export const REST_NEXT_KEY = 'nextTitle';
export const REST_DROP_KEY = 'nextDrop';

/**
 * tag 알림(방금 띄운 '휴식 중' 한 줄) 가운데 data 의 끝나는 시각이 endsAt(epoch ms)인 것에 카운트다운을 얹는다.
 * 끝나는 순간 부품이 그 한 줄을 바꾼다(REST_NEXT_KEY). 다시 부르면 앞의 것은 버린다([+30초]).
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

/**
 * 그 시간을 상태 표시줄 · 잠금 화면에도 바로 보이게 폰에 부탁한다(12/28 대표: "백그라운드 상단 바알림창 여전히 스톱워치가 아니야").
 * 안드로이드 16 의 '실시간 알림'(Live Updates)이다. 부품에 새 함수가 생긴 것이 아니라 알림 data 의 표시 하나로 부탁하고,
 * 되는 폰인지는 부품이 폰에 물어보고 정한다(RestCountdown.finish). 안 되는 폰에서는 예전처럼 알림창 · 잠금 화면의 한 줄로 보인다.
 *  · 안드로이드 15 이하: 상태 표시줄에는 앱 아이콘만 있다. 폰이 앱에 시간을 적을 자리를 주지 않는다.
 *  · 삼성: 실시간 알림을 보여 줄 앱을 삼성이 따로 고른다. 목록에 없는 앱은 개발자 옵션의 '모든 앱의 실시간 알림 보기'를 켠 폰에서만 보인다.
 * 표시(app.json `extra.nativeParts.statusTime`)와 권한(POST_PROMOTED_NOTIFICATIONS)이 든 빌드부터.
 *
 * 끄려면 STATUS_TIME_ON 을 false 로 바꿔 업데이트한다. 알림창의 시간은 그대로 간다.
 */
export const STATUS_TIME_ON = true;
/** 알림 data 에 넣는 표시의 이름(RestCountdown.DATA_STATUS) */
export const STATUS_TIME_KEY = 'statusTime';
export function statusTimeOn(): boolean {
  return STATUS_TIME_ON && hasNativePart('statusTime') && restCountdownOn();
}

/** 카운트다운을 그만둔다 — '다음 세트 차례' 한 줄을 띄우기 전, 알림을 지울 때 */
export function stopRestCountdown(): void {
  const m = native();
  if (!m) return;
  void m.stop().catch((e) => {
    if (__DEV__) console.warn('[restCountdown:stop]', e);
  });
}
