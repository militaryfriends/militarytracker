import { Alert, Platform } from 'react-native';
import { HOSTED, hostAlert } from '../components/AlertHost';
import { popupUp } from '../stores/popupStore';
import { t, tr } from '../i18n';

export interface AlertButton {
  text?: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void;
  /** 채운 버튼으로 보일 것(앱 안 대화상자에서만). 없으면 실행 버튼이 채워진다 */
  main?: boolean;
  /** 이 창의 버튼은 모두 같은 모양(utils/alertLayout.ts) */
  even?: boolean;
}

/**
 * 알림 · 확인 창. 웹과 안드로이드는 앱 안 대화상자(AlertHost — 앱 디자인), iOS 는 시스템 창.
 * React Native 의 Alert.alert 는 웹에서 아무 동작도 하지 않는다 — 호스트가 없을 때 웹은 window.alert / window.confirm 으로 대체한다.
 */
export function showAlert(title0: string, message0?: string, buttons0?: AlertButton[]): void {
  // 네이티브 Alert · window.* 는 앱의 Text 를 지나지 않는다 — 여기서 고른 언어로 바꾼다(src/i18n, 통째로 사전에 있는 글자만)
  const title = tr(title0);
  const message = message0 === undefined ? undefined : tr(message0);
  const buttons = buttons0?.map((b) => (b.text ? { ...b, text: tr(b.text) } : b));
  const list = buttons ?? [];
  // 앱 안 대화상자 — 웹(브라우저가 confirm 을 막아도 답할 수 있게) · 안드로이드(12/24 대표: 시스템 창이 앱 디자인이 아니다).
  // 호스트가 아직 안 떠 있으면(앱이 막 켜지는 중) 아래 시스템 창으로
  if (HOSTED && hostAlert({ title, message, buttons: list })) return;
  if (Platform.OS !== 'web') {
    // 시스템 창은 떠 있는지 물어볼 수 없다 — 버튼마다 닫힘을 듣는다(버튼을 안 준 창은 '확인' 하나를 넣어서)
    const down = popupUp();
    const own: AlertButton[] = buttons?.length ? buttons : [{ text: tr('확인') }];
    Alert.alert(title, message, own.map((b) => ({ ...b, onPress: () => { down(); b.onPress?.(); } })));
    return;
  }

  const body = message ? `${title}\n\n${message}` : title;

  // 버튼이 없거나 하나뿐이면 단순 알림
  if (list.length <= 1) {
    window.alert(body);
    list[0]?.onPress?.();
    return;
  }

  // 취소 + 실행 구조는 confirm 으로 매핑
  const cancel = list.find((b) => b.style === 'cancel');
  const confirmBtn = list.find((b) => b.style !== 'cancel') ?? list[list.length - 1];
  const label = confirmBtn.text ? t('\n\n[확인] {text}', { text: confirmBtn.text }) : '';

  if (window.confirm(body + label)) confirmBtn.onPress?.();
  else cancel?.onPress?.();
}

export default showAlert;
