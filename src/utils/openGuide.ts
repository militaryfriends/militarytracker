/**
 * 가이드 열기 — 인스타 릴스로 보낸다. 폰에 인스타 앱이 있으면 앱이, 없으면 브라우저가 열린다. 웹은 새 탭.
 */
import { Linking, Platform } from 'react-native';
import { guideIgUrl, type Guide } from '../data/guides';

export function openGuide(g: Pick<Guide, 'ig'>): void {
  const url = guideIgUrl(g);
  if (Platform.OS === 'web') {
    window.open(url, '_blank', 'noopener');
    return;
  }
  Linking.openURL(url).catch(() => {});
}
