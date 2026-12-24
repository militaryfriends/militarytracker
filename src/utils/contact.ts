/**
 * 메일로 문의하기(12/25) — 앱 안 '의견 · 오류 보내기'는 로그인해야 저장된다(firestore.rules feedback).
 * 로그인이 안 되는 사람과 화면이 깨진 사람에게는 물어볼 길이 하나도 없어서, 스토어 지원 주소(LEGAL.support)를 그대로 연다.
 * 본문에는 메일을 쓰는 사람 눈에 보이는 것만 넣는다(오류 글 · 앱 버전 · 기종). 보내기는 메일 앱에서 본인이 누른다.
 */
import { Linking } from 'react-native';
import { LEGAL } from '../config/entitlements';
import { appInfo } from '../services/appInfo';
import { t, tr } from '../i18n';
import { showAlert } from './alert';

export function mailSupport(subject: string, detail = ''): void {
  const i = appInfo();
  const body = ['', '', detail, `${i.version} · ${i.platform} ${i.os} · ${i.device}`].filter((x, n) => n < 2 || x).join('\n');
  Linking.openURL(`${LEGAL.support}?subject=${encodeURIComponent(tr(subject))}&body=${encodeURIComponent(body)}`)
    // 메일 앱이 없는 기기 — 주소를 보여 준다
    .catch(() => showAlert('메일 앱을 열지 못했어요', t('이 주소로 메일을 보내 주세요.\n{addr}', { addr: LEGAL.support.replace('mailto:', '') })));
}
