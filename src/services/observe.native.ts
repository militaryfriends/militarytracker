/**
 * 오류 · 비정상 종료 기록 — 앱(12/25). 언제 켜고 무엇을 보내는지는 utils/observeStart.ts, 오류 글에서 지우는 것은 utils/errorScrub.ts.
 *
 * 이 파일을 불러오는 순간 시작한다. 그래서 app/_layout.tsx 의 맨 첫 줄에서 부른다 — 그 뒤에 불러오는 파일에서 난 오류까지 잡는다.
 * (metro 의 inlineRequires 를 켜면 쓰는 순간까지 미뤄져 시작하지 않는다. 엑스포 기본값은 꺼짐이고 metro.config.js 에서도 켜지 않는다.)
 * expo-observe 를 import 로 부르지 않는다: 부품이 없는 1.1.3 까지의 앱이 업데이트로 이 파일을 받아도 죽지 않게(hasNativeObserve).
 */
import type * as ExpoObserve from 'expo-observe';
import { hasNativeObserve } from '../utils/nativeBuild';
import { startObserve } from '../utils/observeStart';

export const reportProblem = startObserve({
  now: Date.now(),
  dev: __DEV__,
  has: hasNativeObserve,
  load: () => (require('expo-observe') as typeof ExpoObserve).Observe,
  errors: typeof ErrorUtils === 'undefined' ? null : ErrorUtils,
});
