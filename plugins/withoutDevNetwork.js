/**
 * 스토어에 올릴 아이폰 빌드에서 개발 도구(expo-dev-client)의 로컬 네트워크 설명과 Bonjour 이름을 뺀다(12/31 심사 점검).
 * 그 플러그인에도 배포 빌드에서 지우는 단계가 있지만, 12/31 에 묶어 보니 설명 글("Expo Dev Launcher uses the local network…")이 남아 있었다.
 * 개발 빌드(EAS 프로필 development)에서는 개발 서버를 찾는 데 쓰므로 그대로 둔다.
 */
const { withInfoPlist } = require('@expo/config-plugins');

const DEV_SERVICE = '_expo._tcp';

module.exports = function withoutDevNetwork(config) {
  return withInfoPlist(config, (c) => {
    if (process.env.EAS_BUILD_PROFILE !== 'production') return c;
    const p = c.modResults;
    if (/Expo Dev Launcher/.test(p.NSLocalNetworkUsageDescription ?? '')) delete p.NSLocalNetworkUsageDescription;
    if (Array.isArray(p.NSBonjourServices)) {
      p.NSBonjourServices = p.NSBonjourServices.filter((x) => x !== DEV_SERVICE);
      if (!p.NSBonjourServices.length) delete p.NSBonjourServices;
    }
    return c;
  });
};
