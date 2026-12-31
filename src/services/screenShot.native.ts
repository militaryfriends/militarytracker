/**
 * 지금 화면 한 장을 JPEG(data URL)로(12/31) — 의견에 저절로 붙일 때 쓴다(feedbackShot.ts).
 * 부품이 이 빌드에 있는지 먼저 본다. 없는 빌드(1.1.5 (27)까지)가 코드 푸시로 이 파일을 받아도 부르지 않는다.
 */
import { Dimensions, PixelRatio, TurboModuleRegistry } from 'react-native';
import { FEEDBACK_PHOTO_MAX } from './feedback';

/** 결과의 폭(px). 글자가 읽히고 한 장이 700KB 아래로 드는 크기 */
const WIDTH_PX = 1080;

const hasShot = (): boolean => {
  try { return !!TurboModuleRegistry.get('RNViewShot'); } catch { return false; }
};

export async function captureShot(): Promise<string | null> {
  if (!hasShot()) return null;
  try {
    const { captureScreen } = require('react-native-view-shot') as typeof import('react-native-view-shot');
    const { width, height } = Dimensions.get('window');
    // 크기는 화면 점(pt)으로 적는다. 기기 배율이 곱해져 나온다
    for (const [px, quality] of [[WIDTH_PX, 0.7], [720, 0.5]] as const) {
      const w = Math.round(Math.min(width, px / PixelRatio.get()));
      const uri = await captureScreen({ format: 'jpg', quality, result: 'data-uri', width: w, height: Math.round((height / width) * w) });
      // 안드로이드 · 아이폰 모두 줄바꿈이 섞여 올 수 있다
      const clean = uri.replace(/\s+/g, '');
      if (clean.startsWith('data:image/') && clean.length <= FEEDBACK_PHOTO_MAX) return clean;
    }
    return null;
  } catch {
    return null;
  }
}
