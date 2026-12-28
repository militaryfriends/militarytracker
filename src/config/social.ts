/**
 * 구글 · 애플 로그인 설정(12/16, 1.1.3 = nativeRev 5 빌드부터). 공개 값이라 커밋해도 된다.
 * 비어 있으면 그 버튼이 숨는다 — 콘솔 설정을 끝내고 값을 넣은 뒤 코드 푸시하면 열린다.
 *
 * 사람이 할 일(한 번):
 *  1. Firebase 콘솔 › Authentication › 로그인 방법 › Google 사용 설정 → '웹 SDK 구성'의 웹 클라이언트 ID → googleWebClientId
 *  2. Google Cloud 콘솔(같은 프로젝트) › 사용자 인증 정보 › OAuth 클라이언트 ID 만들기
 *     · iOS: 번들 ID com.militaryfriends.militarytracker → 클라이언트 ID → googleIosClientId,
 *       그 '역방향 클라이언트 ID'(com.googleusercontent.apps.…) → app.json google-signin 플러그인 iosUrlScheme(빌드 전에)
 *     · Android: 패키지 com.militaryfriends.militarytracker + Play 앱 서명 키의 SHA-1(Play Console › 앱 무결성) — 값은 여기 안 넣는다
 *  3. Firebase 콘솔 › Authentication › Apple 사용 설정(앱만이면 서비스 ID 없이 저장 가능).
 *     계정 삭제 때 애플 토큰을 끊으려면(애플 심사 5.1.1(v)) 같은 화면의 'OAuth 코드 흐름 구성'에 팀 ID · 키 ID · 개인 키(.p8, Sign in with Apple 사용)를 넣는다.
 *     Apple Developer › Identifiers › 이 앱 › Sign in with Apple 사용(eas build 가 자동으로 켜 주기도 한다).
 *
 * 12/25 콘솔에서 확인 · 만든 것(1.1.4 빌드에 부품만 싣고 버튼은 꺼 둠):
 *  · Firebase 의 Google · Apple 로그인은 이미 '사용 설정됨'
 *  · iOS 클라이언트(번들 ID com.militaryfriends.militarytracker): 958822539189-hjurv42hnolqdco47hjjm4bttg13jcfv.apps.googleusercontent.com
 *    → 그 역방향 주소는 app.json 의 google-signin 플러그인 iosUrlScheme 에 들어 있다(1.1.4 빌드부터)
 *  · 12/28 Android 클라이언트 두 개를 만들었다(Play 앱 서명 키가 한 번 바뀌어 예전 키 · 지금 키 하나씩). 아래 두 값은 진짜 폰에서 로그인해 본 뒤에 채운다.
 *    웹 클라이언트 ID(공개 값): 958822539189-5r52alqcktl442nj49egsl67klbbcb72.apps.googleusercontent.com. 채우면 안드로이드 1.1.4 빌드에 구글 버튼이 보이고, 아이폰은 apple 도 켜야 보인다.
 *  · (12/25 에 없던 것) Android 클라이언트(패키지 com.militaryfriends.militarytracker + Play 앱 서명 키 SHA-1). 콘솔에 있는 옛 것들은 com.onmindlabs… 용이다
 * 켜는 순서: Android 클라이언트 만들기 → 아래 두 값 채우기(웹 클라이언트 ID 는 Firebase › Google › 웹 SDK 구성) → apple 을 true → 테스트플라이트에서 확인 → 코드 푸시.
 * 아이폰은 애플 버튼이 같이 보일 때만 구글 버튼이 뜬다(애플 심사 4.8) — 애플 로그인 권한이 든 빌드(nativeParts.appleSignIn)여야 한다.
 */
export const SOCIAL = {
  googleWebClientId: '958822539189-5r52alqcktl442nj49egsl67klbbcb72.apps.googleusercontent.com',
  googleIosClientId: '958822539189-hjurv42hnolqdco47hjjm4bttg13jcfv.apps.googleusercontent.com',
  /** 웹(Firebase 팝업)에서 구글 로그인 — Google 사용 설정만 하면 된다 */
  googleOnWeb: false,
  /**
   * 카카오 · 네이버 로그인 버튼(12/25) — 웹 창으로 다녀오는 방식이라 1.1.4 빌드(nativeParts.webBrowser)부터 코드 푸시로 열 수 있다.
   * 켜기 전에: 카카오 디벨로퍼스 · 네이버 개발자 센터 등록, 서버 문서(serverConfig/socialKr)에 값 넣기, 서버 배포, 실제 폰 확인.
   * 순서와 화면 이름은 docs/social-kr.md. 아이폰은 애플 버튼이 같이 보일 때만 뜬다(애플 심사 4.8).
   * 아이폰 1.1.4 는 심사에 낸 빌드 (25, 가지 claude/live-1225)에 애플 로그인 권한(nativeParts.appleSignIn)이 들어 있어
   * 그 빌드가 승인되면 코드 푸시로 켤 수 있다. 예비 (26)으로 나가면 아이폰은 다음 빌드부터다.
   */
  kakao: false,
  naver: false,
  /** 웹(브라우저)에서도 카카오 · 네이버 버튼 — 앱에서 확인한 뒤에 */
  krOnWeb: false,
  /** 애플 로그인 버튼 — 파이어베이스에서 Apple 을 켜고 실제 폰에서 확인한 뒤 true 로(12/25: 부품만 든 빌드에서 안 돌려 본 버튼이 보이지 않게 꺼 둠) */
  apple: false,
} as const;
