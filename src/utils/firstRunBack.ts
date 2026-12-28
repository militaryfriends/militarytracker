/**
 * 첫 실행(언어 → 인트로 · 성별 → 기능 슬라이드 → 가입 → 온보딩 → 결과)에서 뒤로 가면 어디로 가나. 순수 함수. 화면과 시험이 같이 쓴다.
 * 12/28 대표: "인트로에서 캐릭터 성별 여자로 잘못 선택했으면 뒤로가기 누르면 뒤로 가져야지 안 가진다."
 */
import type { Sex } from './bodyComp';

/**
 * 인트로 화면을 고르기(마지막 장면)에서 바로 여나. 이 기기에서 이미 봤는데 다시 열렸다 = 되돌아온 것이다.
 * 껐다 켰을 때는 라우팅 가드가 인트로를 열지 않으므로 여기까지 오지 않는다.
 */
export const opensAtChoose = (seen: boolean | null): boolean => seen === true;

/** 인트로의 뒤로: 고른 뒤 장면이면 고르기로, 그 앞이면 언어 고르기로. 이미 다음 화면으로 넘어가는 중이면 아무 일도 없다 */
export function introBack(phase: 'play' | 'choose' | 'picked', leaving: boolean): 'choose' | 'language' | 'stay' {
  if (leaving) return 'stay';
  return phase === 'picked' ? 'choose' : 'language';
}

/**
 * 기능 슬라이드의 뒤로: 인트로에서 고른 몸을 아직 온보딩이 가져가지 않았거나 다시 고르던 중에 앱을 껐다 켰으면(repick) 성별 고르기로, 아니면(로그아웃 뒤 등) 첫 화면이라 앱을 내린다.
 * 몇 번째 장이든 한 번에 간다. 장은 4초마다 저절로 넘어가서, 앞 장으로 보내면 고르기까지 몇 번을 눌러야 할지 알 수 없다. 앞 장은 밀어서 본다.
 */
export const welcomeBack = (sex: Sex | null, repick = false): 'intro' | 'exit' => (sex || repick ? 'intro' : 'exit');

/** 첫 장을 오른쪽으로 이만큼(pt) 더 당겼다 놓으면 뒤로. 뒤로 단추가 없는 아이폰용(안드로이드는 0 밑으로 당겨지지 않는다) */
const PULL = 56;
export const pulledBack = (x: number): boolean => x <= -PULL;

/** 온보딩 질문의 뒤로: 앞 질문. 첫 질문이면 처음 가입은 앱을 내리고(아래 화면은 가입 전 화면이라 갈 곳이 아니다), 다시 하기는 열어 준 화면으로 */
export function onboardBack(first: boolean, idx: number): 'prev' | 'exit' | 'pop' {
  if (idx > 0) return 'prev';
  return first ? 'exit' : 'pop';
}

/**
 * 온보딩에서 지금 질문이 보이게 내릴 자리(null = 맨 아래). 앞 질문으로 돌아오면 그 뒤의 답이 아래에 남아 있어, 맨 아래로 내리면
 * 질문 칸이 화면 밖으로 나가고 '고쳤어요'만 보인다(12/28 검수). 질문이 화면보다 길 때와 같이 질문을 맨 위에 둔다.
 */
export const askScrollY = (x: { y: number; h: number; view: number; later: number }): number | null =>
  x.later > 0 || (x.view > 0 && x.h > x.view - 8) ? Math.max(0, x.y - 4) : null;

/** 결과 화면 둘의 뒤로에서 아래에 화면이 없을 때(가입 중에 앱을 껐다 켬) 갈 곳. 가입 중에 홈으로 보내면 라우팅 가드가 다시 여기로 돌려보낸다 */
export function resultFallback(screen: 'compare' | 'cards', done: boolean): '/tabs/home' | '/project/compare' | '/onboard' {
  if (done) return '/tabs/home';
  return screen === 'cards' ? '/project/compare' : '/onboard';
}
