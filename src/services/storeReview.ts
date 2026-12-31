/**
 * 스토어 리뷰 쓰는 곳을 연다(12/29 대표) — 설정 '스토어에 리뷰 쓰기'. 오늘 탭 오른쪽 위는 2027-01-01 부터 다시 '의견'이다(출시 초기에는 의견 받기가 먼저).
 * 아이폰은 리뷰 쓰는 창이 바로 열리고, 안드로이드는 앱 페이지의 리뷰 자리가 열린다(구글은 쓰는 창을 바로 여는 주소를 주지 않는다).
 * 앞에서 별점을 묻거나 좋은 평만 골라 보내지 않는다(애플 5.6.1 · 구글 리뷰 정책). 대가도 걸지 않는다.
 */
import { Linking, Platform } from 'react-native';
import { STORE_LINKS } from '../config/storeLinks';
import { noteRated } from './rating';

export async function openStoreReview(): Promise<void> {
  const ios = Platform.OS === 'ios' || (Platform.OS === 'web' && /iPhone|iPad|Macintosh/.test(globalThis.navigator?.userAgent ?? ''));
  const web = ios ? `${STORE_LINKS.ios}?action=write-review` : `${STORE_LINKS.android}&showAllReviews=true`;
  const app = Platform.OS === 'ios' ? web.replace('https://', 'itms-apps://')
    : Platform.OS === 'android' ? web.replace('https://play.google.com/store/apps/', 'market://') : null;
  // 스스로 리뷰를 쓰러 간 사람에게 별점 창을 또 띄우지 않는다
  void noteRated();
  try {
    await Linking.openURL(app ?? web);
  } catch {
    if (app) await Linking.openURL(web).catch(() => {});
  }
}
