/**
 * Health Connect 권한 창의 '개인정보처리방침' 링크 — 그 신호(rationale)를 받으면 방침 페이지를 연다.
 * Google 은 Health Connect 권한을 쓰는 앱이 이 신호에서 방침을 보여 주기를 요구한다(Play 심사).
 * react-native-health-connect 플러그인은 신호를 메인 화면으로 보내기만 해서(앱이 그냥 켜짐), 작은 화면 하나를 더해 받는다.
 *   Android 13 이하: androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE
 *   Android 14 이상: VIEW_PERMISSION_USAGE (activity-alias, 플러그인이 만든 것을 이 화면으로 돌린다)
 * app.json plugins 에서 'react-native-health-connect' **앞에** 둔다 — 매니페스트 수정은 뒤에 적은 플러그인부터 돌아서, 앞에 둬야 그 플러그인이 붙인 것을 고칠 수 있다.
 */
const fs = require('fs');
const path = require('path');
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require('@expo/config-plugins');

const RATIONALE = 'androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE';
const ACTIVITY = '.HealthRationaleActivity';
const URL = 'https://military-tracker-96bdd.web.app/privacy#health';

function kotlin(pkg) {
  return `package ${pkg}

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle

/** Health Connect 권한 창의 '개인정보처리방침' — 방침 페이지를 브라우저로 열고 닫는다(plugins/withHealthRationale.js 가 만든다) */
class HealthRationaleActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    try {
      startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("${URL}")))
    } catch (e: Exception) {
      // 브라우저가 없으면 그냥 닫는다
    }
    finish()
  }
}
`;
}

const withManifest = (config) =>
  withAndroidManifest(config, (c) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults);
    const main = AndroidConfig.Manifest.getMainActivityOrThrow(c.modResults);
    // 메인 화면에 붙은 rationale 신호는 뗀다
    main['intent-filter'] = (main['intent-filter'] || []).filter(
      (f) => !(f.action || []).some((a) => a.$['android:name'] === RATIONALE)
    );
    app.activity = app.activity || [];
    if (!app.activity.some((a) => a.$['android:name'] === ACTIVITY)) {
      app.activity.push({
        $: { 'android:name': ACTIVITY, 'android:exported': 'true', 'android:theme': '@android:style/Theme.Translucent.NoTitleBar' },
        'intent-filter': [{ action: [{ $: { 'android:name': RATIONALE } }] }],
      });
    }
    for (const alias of app['activity-alias'] || []) {
      if (alias.$['android:name'] === 'ViewPermissionUsageActivity') alias.$['android:targetActivity'] = ACTIVITY;
    }
    return c;
  });

const withSource = (config) =>
  withDangerousMod(config, [
    'android',
    async (c) => {
      const pkg = c.android && c.android.package;
      if (!pkg) throw new Error('withHealthRationale: android.package 가 없다');
      const dir = path.join(c.modRequest.platformProjectRoot, 'app/src/main/java', ...pkg.split('.'));
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'HealthRationaleActivity.kt'), kotlin(pkg));
      return c;
    },
  ]);

module.exports = (config) => withSource(withManifest(config));
