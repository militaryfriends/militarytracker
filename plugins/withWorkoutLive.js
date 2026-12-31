/**
 * 아이폰 잠금 화면 · 다이내믹 아일랜드의 스톱워치 위젯(modules/workout-live)을 앱에 붙인다(12/28).
 * 홈 화면 · 잠금 화면의 '오늘 운동' 위젯(HomeWidget.swift, 12/31)도 같은 칸에 들어 있다. 앱과 위젯이 내용을 나눠 보려면
 * 앱 묶음(App Group)이 둘 다에 있어야 한다. EAS 가 빌드할 때 애플에 등록하고 서명을 새로 만든다(그때 애플 로그인을 물으면 해야 한다).
 * 위젯 칸을 엑스코드 프로젝트에 더하는 순서는 expo-live-activity 0.4.2 의 플러그인(MIT, Copyright (c) 2025 Software Mansion)을 줄여 옮긴 것이다.
 * 칸 이름(LiveActivity)과 묶음 이름은 1.1.4(25) 와 같다. 애플에 이미 등록된 서명을 그대로 쓰려고.
 * 이 줄이 app.json 에 있는 빌드에는 extra.nativeParts.stopwatchLive 도 적는다(src/services/liveActivity.ts 가 본다).
 */
const { withEntitlementsPlist, withInfoPlist, withXcodeProject } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

const TARGET = 'LiveActivity';
const MIN_IOS = '16.2';
const PHASE = 'Embed Foundation Extensions';
/** 앱 묶음 저장소 — modules/home-widget/ios/HomeWidgetModule.swift, HomeWidget.swift 의 group 과 같아야 한다 */
const GROUP = 'group.com.militaryfriends.militarytracker';
const GROUPS = 'com.apple.security.application-groups';
const ENTITLEMENTS = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>${GROUPS}</key>
  <array>
    <string>${GROUP}</string>
  </array>
</dict>
</plist>
`;

/**
 * 위젯 칸의 개인정보 매니페스트(12/31) — 앱 묶음 저장소(UserDefaults)를 읽는 이유 1C8F.1. 없으면 애플이 올릴 때 되돌린다(ITMS-91053).
 * 앱 쪽 매니페스트는 app.json ios.privacyManifests(CA92.1 · 1C8F.1) + 부품들이 적은 것이 합쳐진다.
 */
const PRIVACY = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>NSPrivacyTracking</key>
  <false/>
  <key>NSPrivacyCollectedDataTypes</key>
  <array/>
  <key>NSPrivacyAccessedAPITypes</key>
  <array>
    <dict>
      <key>NSPrivacyAccessedAPIType</key>
      <string>NSPrivacyAccessedAPICategoryUserDefaults</string>
      <key>NSPrivacyAccessedAPITypeReasons</key>
      <array>
        <string>1C8F.1</string>
      </array>
    </dict>
  </array>
</dict>
</plist>
`;

/** 위젯 파일을 ios/LiveActivity 로 옮긴다 */
function copyFiles(root, dest) {
  const from = path.join(root, 'modules', 'workout-live');
  fs.mkdirSync(dest, { recursive: true });
  fs.cpSync(path.join(from, 'widget'), dest, { recursive: true });
  fs.copyFileSync(path.join(from, 'ios', 'WorkoutAttributes.swift'), path.join(dest, 'WorkoutAttributes.swift'));
  fs.writeFileSync(path.join(dest, `${TARGET}.entitlements`), ENTITLEMENTS);
  fs.writeFileSync(path.join(dest, 'PrivacyInfo.xcprivacy'), PRIVACY);
}

function addTarget(project, { bundleId, version, build }) {
  const swift = ['WorkoutAttributes.swift', 'WorkoutLiveWidget.swift', 'HomeWidget.swift'];
  const settings = {
    PRODUCT_NAME: '"$(TARGET_NAME)"',
    SWIFT_VERSION: '5.0',
    TARGETED_DEVICE_FAMILY: '"1,2"',
    INFOPLIST_FILE: `${TARGET}/Info.plist`,
    CURRENT_PROJECT_VERSION: `"${build}"`,
    MARKETING_VERSION: `"${version}"`,
    IPHONEOS_DEPLOYMENT_TARGET: `"${MIN_IOS}"`,
    PRODUCT_BUNDLE_IDENTIFIER: `"${bundleId}"`,
    GENERATE_INFOPLIST_FILE: '"YES"',
    INFOPLIST_KEY_CFBundleDisplayName: TARGET,
    INFOPLIST_KEY_NSHumanReadableCopyright: '""',
    CODE_SIGN_ENTITLEMENTS: `"${TARGET}/${TARGET}.entitlements"`,
    APPLICATION_EXTENSION_API_ONLY: '"YES"',
  };
  const list = project.addXCConfigurationList(
    ['Debug', 'Release'].map((name) => ({
      name, isa: 'XCBuildConfiguration',
      buildSettings: { ...settings, SWIFT_OPTIMIZATION_LEVEL: name === 'Debug' ? '"-Onone"' : '"-O"' },
    })), 'Release', `Build configuration list for PBXNativeTarget "${TARGET}"`);
  const product = project.addProductFile(TARGET, {
    basename: `${TARGET}.appex`, group: PHASE, explicitFileType: 'wrapper.app-extension',
    settings: { ATTRIBUTES: ['RemoveHeadersOnCopy'] }, includeInIndex: 0, path: `${TARGET}.appex`, sourceTree: 'BUILT_PRODUCTS_DIR',
  });
  const uuid = project.generateUuid();
  const target = {
    uuid,
    pbxNativeTarget: {
      isa: 'PBXNativeTarget', name: TARGET, productName: TARGET, productReference: product.fileRef,
      productType: '"com.apple.product-type.app-extension"', buildConfigurationList: list.uuid,
      buildPhases: [], buildRules: [], dependencies: [],
    },
  };
  project.addToPbxNativeTargetSection(target);
  project.addToPbxProjectSection(target);
  const attrs = project.pbxProjectSection()[project.getFirstProject().uuid].attributes;
  attrs.TargetAttributes = { ...attrs.TargetAttributes, [uuid]: { LastSwiftMigration: 1250 } };

  const objects = project.hash.project.objects;
  objects.PBXTargetDependency = objects.PBXTargetDependency || {};
  objects.PBXContainerItemProxy = objects.PBXContainerItemProxy || {};
  const app = project.getFirstTarget().uuid;
  project.addTargetDependency(app, [uuid]);

  project.addBuildPhase(swift, 'PBXSourcesBuildPhase', PHASE, uuid, 'app_extension', '""');
  project.addBuildPhase([], 'PBXCopyFilesBuildPhase', PHASE, app, 'app_extension', '""');
  project.buildPhaseObject('PBXCopyFilesBuildPhase', PHASE, product.target).files.push({ value: product.uuid, comment: `${product.basename} in ${product.group}` });
  project.addToPbxBuildFileSection(product);
  project.addBuildPhase([], 'PBXFrameworksBuildPhase', PHASE, uuid, 'app_extension', '""');
  project.addBuildPhase(['Assets.xcassets', 'PrivacyInfo.xcprivacy'], 'PBXResourcesBuildPhase', PHASE, uuid, 'app_extension', '""');

  const group = project.addPbxGroup([...swift, 'Info.plist', 'Assets.xcassets', 'PrivacyInfo.xcprivacy', `${TARGET}.entitlements`], TARGET, TARGET);
  for (const [key, g] of Object.entries(objects.PBXGroup)) {
    if (g.name === undefined && g.path === undefined && typeof g === 'object') project.addToPbxGroup(group.uuid, key);
  }
}

module.exports = function withWorkoutLive(config) {
  const bundleId = `${config.ios.bundleIdentifier}.${TARGET}`;
  // EAS 가 위젯 칸의 서명을 같이 챙기게 적어 둔다
  const eas = config.extra?.eas ?? {};
  const ext = eas.build?.experimental?.ios?.appExtensions ?? [];
  if (!ext.some((x) => x.targetName === TARGET)) {
    config.extra = {
      ...config.extra,
      eas: {
        ...eas,
        build: {
          ...eas.build,
          experimental: {
            ...eas.build?.experimental,
            ios: { ...eas.build?.experimental?.ios, appExtensions: [...ext, { targetName: TARGET, bundleIdentifier: bundleId, entitlements: { [GROUPS]: [GROUP] } }] },
          },
        },
      },
    };
  }
  config = withInfoPlist(config, (c) => {
    c.modResults.NSSupportsLiveActivities = true;
    return c;
  });
  config = withEntitlementsPlist(config, (c) => {
    c.modResults[GROUPS] = [...new Set([...(c.modResults[GROUPS] ?? []), GROUP])];
    return c;
  });
  return withXcodeProject(config, (c) => {
    copyFiles(c.modRequest.projectRoot, path.join(c.modRequest.platformProjectRoot, TARGET));
    if (!c.modResults.pbxTargetByName(TARGET)) addTarget(c.modResults, { bundleId, version: c.version, build: c.ios.buildNumber || '1' });
    return c;
  });
};
