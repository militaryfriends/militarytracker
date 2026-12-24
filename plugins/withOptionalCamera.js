/**
 * 안드로이드: 카메라를 '없어도 되는 기능'으로 표시한다(12/24).
 * expo-camera 가 CAMERA 권한을 넣으면, 따로 적지 않는 한 Play 가 '뒷면 카메라가 꼭 있어야 하는 앱'으로 보고
 * 카메라가 없는 기기(일부 태블릿 · 크롬북)에서 앱을 숨긴다 — 1.1.2 까지 쓰던 사람이 업데이트를 못 받는다.
 * 카메라는 바코드 · 영양표시를 읽을 때만 쓰고 없으면 글로 적으면 되므로 required="false" 로 둔다.
 */
const { withAndroidManifest } = require('@expo/config-plugins');

const FEATURES = ['android.hardware.camera', 'android.hardware.camera.autofocus'];

module.exports = function withOptionalCamera(config) {
  return withAndroidManifest(config, (c) => {
    const manifest = c.modResults.manifest;
    const list = (manifest['uses-feature'] = manifest['uses-feature'] || []);
    for (const name of FEATURES) {
      const found = list.find((f) => f.$ && f.$['android:name'] === name);
      if (found) found.$['android:required'] = 'false';
      else list.push({ $: { 'android:name': name, 'android:required': 'false' } });
    }
    return c;
  });
};
