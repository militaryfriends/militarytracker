/**
 * 문의를 어디로 받을까(12/26) : 카카오톡 채널 채팅을 여는 조건. React Native 를 부르지 않는 순수 규칙(시험: __tests__/csReview1226.test.ts).
 *
 * 세 가지가 다 맞아야 카카오톡 길이 보인다. 하나라도 아니면 지금처럼 메일(LEGAL.support)만 쓴다.
 *  ① 스위치(KAKAO_CS_ON). 채널을 공개하고 채팅을 켠 뒤에 true 로 바꿔 업데이트한다.
 *     12/26 04시에 로그인 없이 열어 보니 채널이 아직 비공개였다("페이지를 찾을 수 없습니다"). 그 상태로 길을 열면 빈 화면으로 보낸다.
 *  ② 날짜. 개인정보처리방침 1.6 에 카카오톡 문의는 2027년 1월 1일부터라고 공고했다(LEGAL_NEXT_FROM).
 *  ③ 한국어 화면. 채널의 답과 버튼이 한국어뿐이다. 영 · 일 · 중 화면은 메일 그대로.
 *
 * 주소에는 아무것도 붙이지 않는다(회원 번호 · 이메일 금지). 카카오톡이 깔렸는지는 이 빌드에서 알 수 없어서,
 * 카카오톡 길을 보일 때도 메일을 같이 고르게 한다(utils/contact.ts 의 askSupport).
 */
import { LEGAL_NEXT_FROM } from '../config/entitlements';

/** 밀리터리프렌즈 카카오톡 채널의 채팅 주소(공개 아이디 _QQlkX) */
export const KAKAO_CHAT_URL = 'https://pf.kakao.com/_QQlkX/chat';

/** 끄고 켜는 스위치. 채널 공개 + 채팅 켜기가 끝난 것을 확인한 뒤에만 true */
export const KAKAO_CS_ON = false;

export function kakaoCsOpen(now: number, lang: string, on: boolean = KAKAO_CS_ON, from: number = LEGAL_NEXT_FROM): boolean {
  return on && lang === 'ko' && Number.isFinite(now) && now >= from;
}
