/**
 * 1.1.3(nativeRev 4) 지인 테스트 빌드용: Sign in with Apple 권한(entitlement)을 뺀다.
 * expo-apple-authentication 이 package.json 에 들어오면 그 플러그인이 저절로 붙어 권한을 넣는데,
 * 앱 ID 에 그 기능이 아직 안 켜져 있어 iOS 빌드가 서명에서 실패한다(12/18). nativeRev 4 는 애플 로그인을 안 쓴다.
 * 소셜 로그인 빌드(1.1.4 · nativeRev 5)를 낼 때는 app.json 에서 이 줄을 빼고 Apple Developer 에서 기능을 켠다.
 */
const { withEntitlementsPlist } = require('@expo/config-plugins');

module.exports = function withoutAppleSignIn(config) {
  return withEntitlementsPlist(config, (c) => {
    delete c.modResults['com.apple.developer.applesignin'];
    return c;
  });
};
