/**
 * 필수 코드푸시를 미룰 화면(온9, 12/21 7회차 B2) — 첫 실행 흐름(언어 · 인트로 · 시작 · 가입 · 로그인 · 온보딩 · 첫 계산 · 프로젝트 시작)
 * 한가운데서 앱을 다시 켜면 인트로가 처음부터 나오고 가입 입력이 날아간다. 이 화면들에서는 운동 세션처럼 미뤘다가
 * 다른 화면(탭 등)에 닿으면 적용한다. 경로는 expo-router usePathname 값(그룹 괄호 없음).
 *
 * 12/31 언어 고르기('/language')와 기능 슬라이드('/welcome')는 뺐다 — 적은 것이 없는 화면이다. 여기까지 미루니 새로 깐 사람은
 * 빌드에 박힌 옛 가입 화면 · 옛 질문으로 끝까지 갔다(대표 '설치하는 사람들 전부 비밀번호 확인 칸이 바로 떠야'). 새로 깔면 새 코드는
 * 켠 지 몇 초 뒤에 도착하니, 언어 화면이나 슬라이드에서 한 번 다시 켜져 가입부터는 새 판이다. 인트로는 영상이 끊기지 않게 그대로 미룬다.
 */
// '/subscribe' = 첫 프로젝트를 시작하면 바로 이어지는 화면 — 결제 도중에 다시 켜지면 결제 결과를 놓치고 화면도 사라진다(12/26)
// '/social' = 안드로이드에서 카카오 · 네이버 로그인을 마치고 돌아오는 순간의 주소 — 여기서 다시 켜지면 로그인이 끊긴다(12/25)
// '/routine/cardio' = 유산소 타이머 — 세트 운동과 달리 스토어의 session 에 없어서 걷는 중에도 다시 켜졌다. 30분을 걸으며 영상을 보다 돌아오니
// 오늘 탭으로 나와 있었다(2027-01-01 대표 "25분에 끊겨 있네")
const FIRST_RUN = ['/intro', '/auth', '/onboard', '/project/new', '/project/analysis', '/project/compare', '/project/start', '/project/fit', '/project/photo-fit', '/social', '/subscribe', '/routine/cardio'];

// '/project' = 목표 몸 고르기 — 가입하던 사람이 첫 계산 결과('/project/compare')를 막 보거나 여기서 카드를 고르는 중에 다시 켜졌다(12/26).
// 이미 쓰는 사람도 오는 화면이지만 벗어나는 순간 적용되니 늦어지는 것은 그동안뿐이다. 체크인처럼 아래 화면까지 번지지 않게 이 주소 하나만 본다.
const FIRST_RUN_EXACT = ['/project'];

export function deferOtaOn(path: string | null | undefined): boolean {
  if (!path) return false;
  return FIRST_RUN_EXACT.includes(path) || FIRST_RUN.some((p) => path === p || path.startsWith(`${p}/`));
}
