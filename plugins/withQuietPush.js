/**
 * 안드로이드: 구글 푸시(FCM)를 앱이 켜지자마자 스스로 준비하지 않게 한다(12/31).
 * google-services.json 이 들어가면 파이어베이스가 모든 폰에서 켜질 때 푸시 주소를 만든다. 우리는 관리자의 '새 의견 알림'에만 쓰므로
 * 관리자가 스위치를 켤 때만(getDevicePushTokenAsync) 만들게 한다. 회원 폰에서는 아무 주소도 만들지 않는다.
 */
const { withAndroidManifest, AndroidConfig } = require('@expo/config-plugins');

const NAME = 'firebase_messaging_auto_init_enabled';

module.exports = function withQuietPush(config) {
  return withAndroidManifest(config, (c) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults);
    const list = (app['meta-data'] = app['meta-data'] || []);
    const found = list.find((m) => m.$['android:name'] === NAME);
    const item = { 'android:name': NAME, 'android:value': 'false' };
    if (found) found.$ = item;
    else list.push({ $: item });
    return c;
  });
};
