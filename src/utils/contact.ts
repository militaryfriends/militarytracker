/**
 * 메일로 문의하기(12/25) — 앱 안 '의견 · 오류 보내기'는 로그인해야 저장된다(firestore.rules feedback).
 * 로그인이 안 되는 사람과 화면이 깨진 사람에게는 물어볼 길이 하나도 없어서, 스토어 지원 주소(LEGAL.support)를 그대로 연다.
 * 본문에는 메일을 쓰는 사람 눈에 보이는 것만 넣는다(오류 글 · 앱 버전 · 기종). 보내기는 메일 앱에서 본인이 누른다.
 */
import { Linking } from 'react-native';
import { LEGAL } from '../config/entitlements';
import { appInfo } from '../services/appInfo';
import { getLang, t, tr } from '../i18n';
import { showAlert } from './alert';
import { KAKAO_CHAT_URL, kakaoCsOpen } from './supportWay';

export function mailSupport(subject: string, detail = ''): void {
  const i = appInfo();
  const body = ['', '', detail, `${i.version} · ${i.platform} ${i.os} · ${i.device}`].filter((x, n) => n < 2 || x).join('\n');
  Linking.openURL(`${LEGAL.support}?subject=${encodeURIComponent(tr(subject))}&body=${encodeURIComponent(body)}`)
    // 메일 앱이 없는 기기 — 주소를 보여 준다
    .catch(() => showAlert('메일 앱을 열지 못했어요', t('이 주소로 메일을 보내 주세요.\n{addr}', { addr: LEGAL.support.replace('mailto:', '') })));
}

/** 지금 카카오톡 채널 문의가 열려 있나(스위치 · 2027-01-01 · 한국어 화면, utils/supportWay.ts) */
export const kakaoCsNow = (): boolean => kakaoCsOpen(Date.now(), getLang());

/** 카카오톡 채널 채팅을 연다. 주소에는 아무것도 붙이지 않는다. 못 열면 메일로 */
export function openKakaoChat(subject = '밀리터리트래커 문의', detail = ''): void {
  Linking.openURL(KAKAO_CHAT_URL).catch(() => mailSupport(subject, detail));
}

/**
 * 문의하기(12/26) : 카카오톡 채널이 열려 있으면 카카오톡과 메일 중에 고르게 하고, 아니면 지금처럼 바로 메일.
 * 카카오톡이 안 깔린 폰도 있어서 메일을 빼지 않는다. 오류 글(detail)은 메일에만 담긴다.
 */
export function askSupport(subject: string, detail = ''): void {
  if (!kakaoCsNow()) { mailSupport(subject, detail); return; }
  showAlert('어디로 문의할까요?', undefined, [
    { text: '닫기', style: 'cancel' },
    { text: '메일로 문의', onPress: () => mailSupport(subject, detail) },
    { text: '카카오톡으로 문의', onPress: () => openKakaoChat(subject, detail) },
  ]);
}
